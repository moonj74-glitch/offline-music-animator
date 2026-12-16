"""Private Windows launcher. Node owns the safety pipe, this process owns the job.
Never run the requested command outside the job, even if nesting is unsupported.
"""
import ctypes as c
from ctypes import wintypes as w
import hashlib
import msvcrt
import os
import subprocess
import sys
import threading
import time

kernel = c.WinDLL("kernel32", use_last_error=True)
P, H, D, S = c.c_void_p, w.HANDLE, w.DWORD, c.c_size_t


def api(name, result, *args):
    fn = getattr(kernel, name)
    fn.restype, fn.argtypes = result, args
    return fn


def check(value):
    if not value:
        raise c.WinError(c.get_last_error())
    return value


class Limits(c.Structure):
    _fields_ = [('process_time', c.c_int64), ('job_time', c.c_int64),
                ('flags', D), ('min_ws', S), ('max_ws', S), ('count', D),
                ('affinity', S), ('priority', D), ('schedule', D),
                ('io', c.c_uint64 * 6), ('memory', S * 4)]


class Accounting(c.Structure):
    _fields_ = [('times', c.c_int64 * 4), ('faults', D), ('total', D),
                ('active', D), ('terminated', D)]


class StartupEx(c.Structure):
    _fields_ = [('cb', D), ('strings', P * 3), ('coords', D * 7), ('flags', D),
                ('show', w.WORD), ('reserved', w.WORD), ('bytes', P),
                ('stdin', H), ('stdout', H), ('stderr', H), ('attributes', P)]


class Proc(c.Structure):
    _fields_ = [('process', H), ('thread', H), ('pid', D), ('tid', D)]


close = api('CloseHandle', w.BOOL, H)
create_lock = api('CreateFileW', H, w.LPCWSTR, D, D, P, D, D, H)
create_job = api('CreateJobObjectW', H, P, w.LPCWSTR)
set_info = api('SetInformationJobObject', w.BOOL, H, D, P, D)
query = api('QueryInformationJobObject', w.BOOL, H, D, P, D, P)
terminate = api('TerminateJobObject', w.BOOL, H, w.UINT)
init = api('InitializeProcThreadAttributeList', w.BOOL, P, D, D, P)
update = api('UpdateProcThreadAttribute', w.BOOL, P, D, S, P, S, P, P)
destroy = api('DeleteProcThreadAttributeList', None, P)
create = api('CreateProcessW', w.BOOL, w.LPCWSTR, w.LPWSTR, P, P, w.BOOL, D,
             P, w.LPCWSTR, P, P)
wait = api('WaitForSingleObject', D, H, D)
exit_code = api('GetExitCodeProcess', w.BOOL, H, P)


def launch(job, argv, log):
    # STARTUPINFOEX: at creation, join the job and inherit only NUL and the log.
    size = S()
    init(None, 2, 0, c.byref(size))
    check(size.value)
    attrs = c.create_string_buffer(size.value)
    check(init(attrs, 2, 0, c.byref(size)))
    try:
        jobs = (H * 1)(job)
        check(update(attrs, 0, 0x2000D, jobs, c.sizeof(jobs), None, None))
        with open(os.devnull, 'rb') as src, open(log, 'xb') as dst:
            handles = (H * 2)(*(msvcrt.get_osfhandle(f.fileno()) for f in (src, dst)))
            for handle in handles:
                os.set_handle_inheritable(handle, True)
            check(update(attrs, 0, 0x20002, handles, c.sizeof(handles), None, None))
            si = StartupEx(cb=c.sizeof(StartupEx), flags=0x100, stdin=handles[0],
                           stdout=handles[1], stderr=handles[1], attributes=c.addressof(attrs))
            pi = Proc()
            cmd = c.create_unicode_buffer(subprocess.list2cmdline(argv))
            flags = (subprocess.CREATE_NO_WINDOW | subprocess.BELOW_NORMAL_PRIORITY_CLASS
                     | 0x80000)  # EXTENDED_STARTUPINFO_PRESENT
            check(create(argv[0], cmd, None, None, True, flags, None, None,
                         c.byref(si), c.byref(pi)))
            close(pi.thread)
            return pi.process
    finally:
        destroy(attrs)


def active(job):
    counts = Accounting()
    check(query(job, 1, c.byref(counts), c.sizeof(counts), None))
    return counts.active


class Lease:
    """Only a healthy Node monitor may keep the render alive."""
    def __init__(self):
        self.stop = threading.Event()
        self.last = time.monotonic()
        threading.Thread(target=self.read, daemon=True).start()

    def read(self):
        try:
            while os.read(0, 1) == b'+':
                self.last = time.monotonic()
        finally:
            self.stop.set()

    def verify(self):
        if self.stop.is_set() or time.monotonic() - self.last > 16:
            raise RuntimeError('Safety monitor disconnected, stopped or overdue')


def supervise(lock, log, argv):
    # CREATE_NEW + FILE_FLAG_DELETE_ON_CLOSE. A pre-existing legacy lock is
    # never opened, deleted or used to identify a process to kill.
    guard = create_lock(lock, 0x40000000, 0, None, 1, 0x04000000, None)
    if guard == H(-1).value:
        raise RuntimeError('GPU lock unavailable. Inspect active jobs and legacy lock.')
    job = proc = None
    owned = False
    try:
        # A second barrier while Windows finishes tearing down a crashed tree.
        name = 'Global\\Animator-' + hashlib.sha256(os.path.normcase(lock).encode()).hexdigest()
        c.set_last_error(0)
        job = check(create_job(None, name))
        if c.get_last_error() == 183:
            raise RuntimeError('Previous job still present. Refusing overlapping work.')
        owned = True
        limits = Limits(flags=0x2000)  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        check(set_info(job, 9, c.byref(limits), c.sizeof(limits)))
        if os.read(0, 1) != b'+':
            raise RuntimeError('No safety monitor')
        lease = Lease()
        lease.verify()
        proc = launch(job, argv, log)
        while True:
            lease.verify()
            state = wait(proc, 50)
            if state == 0:
                break
            if state != 258:
                raise c.WinError(c.get_last_error())
        code = D()
        check(exit_code(proc, c.byref(code)))
        if code.value:
            raise RuntimeError(f'Model exited {code.value}. Inspect {log}')
        close(proc)
        proc = None
        # Accounting can lag the signalled root. Keep monitoring during drain.
        deadline = time.monotonic() + 1
        while active(job):
            lease.verify()
            if time.monotonic() >= deadline:
                raise RuntimeError('Model exited with live descendants. Rejecting output.')
            time.sleep(.02)
        lease.verify()
    finally:
        try:
            if job and owned and active(job):
                check(terminate(job, 1))
                deadline = time.monotonic() + 10
                while active(job):
                    if time.monotonic() >= deadline:
                        raise RuntimeError('Job did not drain. Check processes before retrying.')
                    time.sleep(.02)
        finally:
            if proc:
                close(proc)
            if job:
                close(job)
            close(guard)


if __name__ == '__main__':
    try:
        supervise(sys.argv[1], sys.argv[2], sys.argv[3:])
        print("DRAINED", flush=True)
    except Exception as error:
        print(f'GPU supervisor: {error}', file=sys.stderr)
        sys.exit(1)

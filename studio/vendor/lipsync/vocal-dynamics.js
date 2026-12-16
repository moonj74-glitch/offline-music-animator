(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.VocalDynamics = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var VOWELS = ["AH","AA","UH","EH","EE","IH","OH","OO","AW","AY","OW","EY"];
  var CLOSED = ["REST","M","B","P"];
  var isInt = function (v) { return typeof v === "number" && Number.isFinite(v) && Math.floor(v) === v; };
  var fin01 = function (v) { return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1; };
  function dense(a) { return Array.isArray(a) && Reflect.ownKeys(a).length===a.length+1 && Array.from({length:a.length},(_,i)=>i).every(i=>{let x=Object.getOwnPropertyDescriptor(a,String(i));return x && "value" in x && x.enumerable;}); }
  var IN_KEYS = ["keys","sounds","energy","start","end","amount","mode"];

  function apply(input) {
    if (!input || typeof input !== "object" || Array.isArray(input) || Object.getPrototypeOf(input)!==Object.prototype) throw new Error("bad input");
    var ks = Reflect.ownKeys(input);
    if (ks.length !== IN_KEYS.length || !IN_KEYS.every(function (k) { var x=Object.getOwnPropertyDescriptor(input,k);return x && "value" in x && x.enumerable; }))
      throw new Error("input exact keys: keys,sounds,energy,start,end,amount,mode");
    var keys = input.keys, sounds = input.sounds, energy = input.energy;
    var start = input.start, end = input.end, amount = input.amount, mode = input.mode;
    if (!Array.isArray(keys) || keys.length < 2 || keys.length > 720) throw new Error("keys 2..720 dense");
    var N = keys.length;
    if (!dense(keys)) throw Error("sparse or accessor keys");
    if (!Array.isArray(sounds) || sounds.length !== N || !Array.isArray(energy) || energy.length !== N || !dense(sounds) || !dense(energy)) throw new Error("dense equal-length arrays");
    if (!isInt(start) || !isInt(end) || start < 0 || end > N - 1 || start > end) throw new Error("start/end inclusive ints in range");
    if (!fin01(amount)) throw new Error("amount 0..1");
    if (["accent","restrain","contrast"].indexOf(mode) < 0) throw new Error("bad mode");
    keys.forEach(function (k, f) {
      if (!Array.isArray(k) || k.length !== 3 || !dense(k) || k[0] !== f || !fin01(k[1]) || !fin01(k[2]))
        throw new Error("key row " + f + " must be [frame,opening,roundness], frames 0..N-1 ascending, controls 0..1");
    });
    sounds.forEach(function (s, f) {
      if (typeof s !== "string" || !/^[A-Z]{1,12}$/.test(s)) throw new Error("sound " + f + " must be safe uppercase token 1..12");
    });
    var flat = energy.every(function (e) { return e === null; });
    if (!flat && !energy.every(function (e) { return fin01(e); })) throw new Error("energy all null or all finite 0..1");

    var out = keys.map(function (k) { return [k[0], k[1], k[2]]; }); // fresh, no mutation
    var edits = [], changedFrames = [], skippedFrames = [];
    if (!flat && amount > 0) {
      for (var f = start; f <= end; f++) {
        var snd = sounds[f], open = keys[f][1];
        var isV = VOWELS.indexOf(snd) >= 0, isC = CLOSED.indexOf(snd) >= 0;
        if (isC || !isV) { skippedFrames.push({ frame: f, sound: snd, reason: isC ? "protected-closure" : "nonvowel" }); continue; }
        if (open === 0) { skippedFrames.push({ frame: f, sound: snd, reason: "closed" }); continue; } // preserve intentional closure
        var e = energy[f], v;
        if (mode === "accent") v = open + (1 - open) * amount * 0.25 * e;
        else if (mode === "restrain") v = open * (1 - amount * 0.25 * (1 - e));
        else v = e >= 0.5 ? open + (1 - open) * amount * 0.25 * (2 * e - 1) : open * (1 - amount * 0.25 * (1 - 2 * e));
        if(v===open) continue;
        v = Math.min(1, Math.max(0, Math.round(v * 10000) / 10000)); // only changed values rounded to 4 decimals
        if (v !== open) {
          out[f][1] = v;
          edits.push({ frame: f, expectedOpening: keys[f][1], expectedRoundness: keys[f][2], opening: v, roundness: keys[f][2] });
          changedFrames.push(f);
        }
      }
    }
    return { keys: out, edits: edits, changedFrames: changedFrames, skippedFrames: skippedFrames,
      flatEnergy: flat, method: "audio-energy-vowel-dynamics", requiresReview: true, approved: false };
  }

  return { apply: apply };
});

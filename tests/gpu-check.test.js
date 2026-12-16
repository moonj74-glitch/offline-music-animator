'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {check} = require('../gpu-check');

test('GPU probe fails safely when tools are unavailable and never makes API calls', () => {
  const info = check({test:true,nvidiaSmi:path.join(__dirname,'missing-nvidia'),ffmpeg:path.join(__dirname,'missing-ffmpeg')});
  assert.equal(info.apiCalls,0);
  assert.equal(info.gpu,null);
  assert.equal(info.encoderListed,false);
  assert.equal(info.encodingTest,'unavailable');
});

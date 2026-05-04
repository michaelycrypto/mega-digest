#!/usr/bin/env node
'use strict';

/** Minimal sanity check for user stamping + weight=3 forced inclusion (non-network). */

const assert = require('assert');
const { rankAndPackClustered, stampMessages } = require('../src/pipeline.js');

const userWeights = {
  '999888777': { role: 'admin', weight: 3 },
  '111': { role: 'builder', weight: 2 },
};

const filler = {
  id: 50,
  senderKey: '000',
  text:
    'Long enough filler message debating megaeth tokenomics incentives sequencer risk vault liquidity narrative.',
  reactionCount: 0,
  threadReplyCount: 0,
  replyToMsgId: null,
  forwarded: false,
};

const weightThreeGm = {
  id: 51,
  senderKey: '999888777',
  text: 'gm',
  reactionCount: 0,
  threadReplyCount: 0,
  replyToMsgId: null,
  forwarded: false,
};

const stamped = stampMessages([filler, weightThreeGm], userWeights);
assert.strictEqual(stamped[1]._weight, 3);
assert.strictEqual(stamped[1]._role, 'admin');

const { packedContext, stats } = rankAndPackClustered([filler, weightThreeGm], {
  topN: 5,
  maxPackChars: 8000,
  packMaxMsgChars: 200,
  maxTopicClusters: 8,
  topicPackFloorChars: 2500,
  headerReserveChars: 900,
  userWeights,
});

assert.ok(packedContext.includes('role=admin'), packedContext);
assert.ok(packedContext.includes('weight=3'), packedContext);
assert.ok(packedContext.includes(' :: gm'), packedContext);
assert.ok(stats.forcedWeight3Count >= 1);

console.log('smoke-user-weights: ok');

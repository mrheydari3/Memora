import assert from 'node:assert/strict';
import test from 'node:test';
import { DEV_PORT_BASE, DEV_PORT_SPAN, devPortFor } from './dev-port';

test('a worktree gets a stable port inside the reserved range', () => {
  const first = devPortFor('/Users/example/Desktop/Memora-stage-c');
  const second = devPortFor('/Users/example/Desktop/Memora-stage-c');
  assert.equal(first, second, 'the same checkout must not move ports between runs');
  assert.ok(first >= DEV_PORT_BASE && first < DEV_PORT_BASE + DEV_PORT_SPAN);
});

test('two checkouts do not share a port', () => {
  // STAB-024: the shared checkout and a worktree must not collide, or the suite
  // can attach to the other one's server.
  const ports = new Set(
    ['Memora', 'Memora-stage-c', 'Memora-stability', 'Memora-motion'].map((name) =>
      devPortFor(`/Users/example/Desktop/${name}`)
    )
  );
  assert.equal(ports.size, 4);
});

import { describe, expect, it } from 'vitest';
import { BLOCK_IDS, blockToByte, byteToBlock } from '../../../src/world/blocks-index';

describe('blocks-index', () => {
  it('lists every block id once', () => {
    expect(BLOCK_IDS.length).toBe(36);
    expect(new Set(BLOCK_IDS).size).toBe(BLOCK_IDS.length);
  });

  it('round-trips every block through its byte (index + 1)', () => {
    BLOCK_IDS.forEach((id, i) => {
      expect(blockToByte(id)).toBe(i + 1);
      expect(byteToBlock(i + 1)).toBe(id);
    });
  });

  it('keeps the first ids stable for saved worlds', () => {
    expect(blockToByte('grass')).toBe(1);
    expect(blockToByte('dirt')).toBe(2);
    expect(blockToByte('stone')).toBe(3);
  });

  it('maps 0 and unknown bytes to null', () => {
    expect(byteToBlock(0)).toBeNull();
    expect(byteToBlock(200)).toBeNull();
    expect(byteToBlock(-1)).toBeNull();
  });
});

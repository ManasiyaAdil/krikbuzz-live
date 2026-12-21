import { describe, expect, it } from 'vitest';
import { parseUpgradeRequest } from '../../backend/src/ws/protocol';

describe('WebSocket Upgrade Request Parsing & Security', () => {
  it('accepts valid /ws?matchId=demo&since=0 and defaults omitted since to 0', () => {
    expect(parseUpgradeRequest('/ws?matchId=demo&since=0')).toEqual({
      ok: true,
      value: { matchId: 'demo', since: 0 }
    });
    expect(parseUpgradeRequest('/ws?matchId=demo')).toEqual({
      ok: true,
      value: { matchId: 'demo', since: 0 }
    });
    expect(parseUpgradeRequest('/ws?matchId=demo&since=102')).toEqual({
      ok: true,
      value: { matchId: 'demo', since: 102 }
    });
  });

  it('rejects wrong path, missing/invalid matchId, negative/float/non-numeric since', () => {
    expect(parseUpgradeRequest('/socket?matchId=demo').ok).toBe(false);
    expect(parseUpgradeRequest('/ws').ok).toBe(false);
    expect(parseUpgradeRequest('/ws?matchId=../admin&since=0').ok).toBe(false);
    expect(parseUpgradeRequest('/ws?matchId=demo&since=-1').ok).toBe(false);
    expect(parseUpgradeRequest('/ws?matchId=demo&since=1.5').ok).toBe(false);
    expect(parseUpgradeRequest('/ws?matchId=demo&since=abc').ok).toBe(false);
    expect(parseUpgradeRequest('/ws?matchId=demo&since=999999999999999999999').ok).toBe(false);
  });
});

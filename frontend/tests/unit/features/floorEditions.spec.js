import { describe, expect, it, vi } from 'vitest';
import { createEditionGuard, destination } from '@/features/floorEditions';

const id = 'abcdef0123456789abcdef01';
const home = { matched: [{}], params: {}, path: '/', fullPath: '/' };
const floor = { matched: [{}], params: { floor_id: id }, path: '/floor/' + id, fullPath: '/floor/' + id };
const win = () => ({
  location: { assign: vi.fn(), replace: vi.fn(), origin: 'https://demo.example', href: 'https://demo.example/' },
  fetch: vi.fn(async () => ({ ok: true, json: async () => ({ build: 's1' }) })),
  document: { querySelectorAll: vi.fn(() => []) },
});

describe('edition navigation', () => {
  it('resolves a login destination only when the floor is unambiguous', () => {
    expect(destination({ path: '/login', query: { floor_id: id } })).toBe(id);
    expect(destination({ path: '/login', query: { floor_id: [id, id] } })).toBe('home');
    expect(destination({ path: '/', query: { floor_id: id } })).toBe('home');
  });

  it('does not reload on first load or during navigation within the same floor', async () => {
    const w = win();
    const guard = createEditionGuard(w, 's1');
    expect(await guard(floor, { matched: [] })).toBe(true);
    expect(await guard({ ...floor, fullPath: floor.path + '/room/r' }, floor)).toBe(true);
    expect(w.fetch).not.toHaveBeenCalled();
  });

  it('avoids a reload for another floor on the same edition', async () => {
    const w = win();
    expect(await createEditionGuard(w, 's1')(floor, home)).toBe(true);
    expect(w.fetch).toHaveBeenCalledWith('/__ui/resolve/' + id, { cache: 'no-store' });
    expect(w.location.assign).not.toHaveBeenCalled();
  });

  it('retains query and fragment on the new document, without sending them to resolve', async () => {
    const w = win();
    const fullPath = floor.path + '/room/r/join?activity=123#test-fragment';
    expect(await createEditionGuard(w, 'l1')({ ...floor, fullPath }, home)).toBe(false);
    expect(w.fetch).toHaveBeenCalledWith('/__ui/resolve/' + id, { cache: 'no-store' });
    expect(w.location.assign).toHaveBeenCalledWith(w.location.origin + fullPath);
  });

  it('replaces a back navigation rather than duplicating it', async () => {
    const w = win();
    w.location.href = w.location.origin + floor.path;
    await createEditionGuard(w, 'l2')(floor, home);
    expect(w.location.replace).toHaveBeenCalledWith(w.location.href);
  });

  it('does not leave an editor opened while the request was pending', async () => {
    const w = win();
    w.document.querySelectorAll.mockReturnValueOnce([]).mockReturnValue([{ getClientRects: () => [{}] }]);
    const guard = createEditionGuard(w, 'l3');
    expect(await guard(floor, home)).toBe(false);
    expect(await guard(floor, home)).toBe(false);
    expect(w.fetch).toHaveBeenCalledTimes(1);
    expect(w.location.assign).not.toHaveBeenCalled();
  });

  it('ignores late responses after the user changes destination', async () => {
    const w = win();
    const guard = createEditionGuard(w, 'l1');
    const pending = guard(floor, home);
    expect(await guard(home, home)).toBe(true);
    expect(await pending).toBe(false);
    expect(w.location.assign).not.toHaveBeenCalled();
  });

  it('does not navigate away from this origin', async () => {
    const w = win();
    expect(await createEditionGuard(w, 'l1')({ ...floor, fullPath: '//other.example/' }, home)).toBe(false);
    expect(w.location.assign).not.toHaveBeenCalled();
  });
});

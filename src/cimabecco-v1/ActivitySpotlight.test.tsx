// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { PointerEvent } from 'react';
import { useActivitySpotlight } from './ActivitySpotlight';

const activities = [{ id: 'a', title: 'Sentiero' }, { id: 'b', title: 'Ferrata' }];
const mouse = { pointerType: 'mouse' } as PointerEvent<HTMLElement>;
const touch = { pointerType: 'touch' } as PointerEvent<HTMLElement>;

describe('CimaBecco V1 activity spotlight', () => {
  it('ripristina la copertina dopo il mouseleave', () => {
    const { result } = renderHook(() => useActivitySpotlight(activities, (x) => x.id));
    expect(result.current.showingCover).toBe(true);
    act(() => result.current.onRowPointerEnter(mouse, 'a'));
    expect(result.current.activeItem?.id).toBe('a');
    act(() => result.current.onRowPointerEnter(mouse, 'b'));
    expect(result.current.activeItem?.id).toBe('b');
    act(() => result.current.onListPointerLeave(mouse));
    expect(result.current.showingCover).toBe(true);
  });

  it('il tap mantiene la scelta e non usa mouseleave sintetico', () => {
    const { result } = renderHook(() => useActivitySpotlight(activities, (x) => x.id));
    act(() => result.current.onRowPointerEnter(touch, 'a'));
    expect(result.current.activeItem).toBeNull();
    act(() => result.current.select('a'));
    act(() => result.current.onListPointerLeave(touch));
    expect(result.current.activeItem?.id).toBe('a');
    act(() => result.current.showCover());
    expect(result.current.activeItem).toBeNull();
  });
  it('pins a clicked map so it remains accessible when the pointer leaves the list', () => {
    const { result } = renderHook(() => useActivitySpotlight(activities, x => x.id));
    act(() => result.current.select('a'));
    act(() => result.current.onRowPointerEnter(mouse, 'b'));
    expect(result.current.activeItem?.id).toBe('b');
    act(() => result.current.onListPointerLeave(mouse));
    expect(result.current.activeItem?.id).toBe('a');
    act(() => result.current.showCover());
    expect(result.current.activeItem).toBeNull();
  });
});

import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PullToRefresh, RELOAD_PAGE } from './pull-to-refresh';

@Component({
  imports: [PullToRefresh],
  template: `
    <header style="position: sticky"><app-pull-to-refresh /></header>
    <main>
      <p class="text">Some text</p>
      <div class="leaflet-container">A map</div>
      <div class="list" style="overflow-y: auto; height: 50px"><div style="height: 500px">A long list</div></div>
    </main>
  `,
})
class Host {}

async function render({ phone = true } = {}) {
  window.matchMedia = vi.fn((query: string) => ({ matches: phone && query === '(max-width: 991.98px)' }) as MediaQueryList);
  const reload = vi.fn();
  TestBed.configureTestingModule({ providers: [{ provide: RELOAD_PAGE, useValue: reload }] });
  const fixture: ComponentFixture<Host> = TestBed.createComponent(Host);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement; // in the document: touches reach its listeners

  /** Fires a touch event with one finger at (x, y), from the target: whether the page may still move. */
  const touch = (type: string, target: Element, x = 100, y = 100) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [{ clientX: x, clientY: y }] });
    return target.dispatchEvent(event);
  };
  /** Pulls from (100, 100) down by each distance in turn, then lets go: whether each move left the page free. */
  const pull = async (target: Element, ...downs: number[]) => {
    touch('touchstart', target);
    const free = downs.map((down) => touch('touchmove', target, 100, 100 + down));
    await fixture.whenStable();
    return free;
  };
  const indicator = () => element.querySelector<HTMLElement>('.pull')!;
  return {
    reload,
    pull,
    touch,
    indicator,
    text: element.querySelector('.text')!,
    map: element.querySelector('.leaflet-container')!,
    list: element.querySelector<HTMLElement>('.list')!,
    letGo: async () => {
      touch('touchend', element);
      await fixture.whenStable();
    },
  };
}

describe('pull to refresh', () => {
  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia;
  });

  it('brings the reload icon down as the page is pulled at the top, holding the page still, and reloads when let go far enough', async () => {
    const view = await render();

    expect(await view.pull(view.text, 40)).toEqual([false]); // the page held still
    expect(view.indicator().style.getPropertyValue('--pull')).toBe('20px');
    expect(view.indicator().classList).not.toContain('ready');

    await view.pull(view.text, 160);
    expect(view.indicator().style.getPropertyValue('--pull')).toBe('80px');
    expect(view.indicator().classList).toContain('ready');

    await view.letGo();
    expect(view.indicator().classList).toContain('reloading');
    expect(view.reload).not.toHaveBeenCalled(); // the icon turns a moment first
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(view.reload).toHaveBeenCalledOnce();
  });

  it('puts the icon back without reloading when let go too soon', async () => {
    const view = await render();

    await view.pull(view.text, 100); // 50px of the 64 needed
    await view.letGo();

    expect(view.indicator().style.getPropertyValue('--pull')).toBe('0px');
    expect(view.indicator().classList).not.toContain('reloading');
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(view.reload).not.toHaveBeenCalled();
  });

  it('leaves alone a scroll up, a sideways swipe, the map, a scrolled list and a scrolled page', async () => {
    const view = await render();

    expect(await view.pull(view.text, -40)).toEqual([true]); // up: a scroll
    view.touch('touchstart', view.text);
    expect(view.touch('touchmove', view.text, 160, 120)).toBe(true); // more sideways than down
    expect(await view.pull(view.map, 160)).toEqual([true]);
    Object.defineProperty(view.list, 'scrollTop', { configurable: true, value: 100 });
    expect(await view.pull(view.list.firstElementChild!, 160)).toEqual([true]);
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 200 });
    expect(await view.pull(view.text, 160)).toEqual([true]);
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    await view.letGo();

    expect(view.indicator().style.getPropertyValue('--pull')).toBe('0px');
    expect(view.reload).not.toHaveBeenCalled();
  });

  it('is only for the phone layout', async () => {
    const view = await render({ phone: false });

    expect(await view.pull(view.text, 160)).toEqual([true]);
    await view.letGo();
    expect(view.reload).not.toHaveBeenCalled();
  });
});

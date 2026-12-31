import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { Markdown, markdownText } from './markdown';

/** The element app-markdown renders for `source`, after Angular's sanitizer. */
async function render(source: string): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(Markdown);
  fixture.componentRef.setInput('source', source);
  await fixture.whenStable();
  return (fixture.nativeElement as HTMLElement).querySelector('.markdown')!;
}

describe('markdown', () => {
  it('renders headings, emphasis, lists, code and tables', async () => {
    const html = await render(
      ['# Title', '', 'Some **bold** and *italic* and `code`.', '', '- one', '- two', '', '1. first', '', '| a | b |', '|---|---|', '| 1 | 2 |'].join('\n'),
    );

    expect(html.querySelector('h1')?.textContent).toBe('Title');
    expect(html.querySelector('strong')?.textContent).toBe('bold');
    expect(html.querySelector('em')?.textContent).toBe('italic');
    expect(html.querySelector('code')?.textContent).toBe('code');
    expect([...html.querySelectorAll('ul > li')].map((li) => li.textContent)).toEqual(['one', 'two']);
    expect(html.querySelector('ol > li')?.textContent).toBe('first');
    expect(html.querySelector('table td')?.textContent).toBe('1');
  });

  it('keeps a single line break, as plain notes written before were shown', async () => {
    const html = await render('Work account.\nThe backup phone has it too.');

    expect(html.querySelectorAll('p')).toHaveLength(1);
    expect(html.querySelectorAll('p br')).toHaveLength(1);
  });

  it('opens links in a new tab, and never runs a javascript: link', async () => {
    const html = await render('[help](https://example.test/help) and [bad](javascript:alert(1)) and https://example.test/bare');
    const links = [...html.querySelectorAll('a')];

    expect(links[0].getAttribute('href')).toBe('https://example.test/help');
    expect(links[0].getAttribute('target')).toBe('_blank');
    expect(links[0].getAttribute('rel')).toBe('noopener noreferrer');
    expect(links[1].getAttribute('href')).not.toMatch(/^javascript:/);
    expect(links[2].getAttribute('href')).toBe('https://example.test/bare');
  });

  it('shows HTML typed in the text as text', async () => {
    const html = await render('<b>bold?</b> <img src=x onerror="alert(1)">\n\n<script>alert(1)</script>');

    expect(html.querySelector('b, img, script')).toBeNull();
    expect(html.textContent).toContain('<b>bold?</b>');
    expect(html.textContent).toContain('<script>alert(1)</script>');
  });

  it('draws task-list boxes as icons', async () => {
    const html = await render('- [x] done\n- [ ] to do');

    expect(html.querySelector('input')).toBeNull();
    expect([...html.querySelectorAll('li .task-box')].map((icon) => icon.classList.contains('bi-check-square'))).toEqual([true, false]);
  });

  it('gives the words without the marks, on one line', () => {
    expect(markdownText('# Title\n\nSome **bold** and [a link](https://example.test).\n- one\n- two')).toBe(
      'Title Some bold and a link. one two',
    );
    expect(markdownText('first line\nsecond line')).toBe('first line second line');
    expect(markdownText('<i>typed</i>')).toBe('<i>typed</i>');
  });
});

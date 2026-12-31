import { ChangeDetectionStrategy, Component, Pipe, PipeTransform, computed, input } from '@angular/core';
import { Marked, Renderer, Tokens } from 'marked';

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

/**
 * GitHub-flavoured Markdown, with a single line break kept as a line break: notes written before
 * Markdown was supported read as they did. HTML typed in the text is shown as typed, links open in a
 * new tab, and task-list boxes are icons. Angular's sanitizer still cleans the result when it is bound
 * to innerHTML, so a `javascript:` link, for example, never runs.
 */
const markdown = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    html({ text }: Tokens.HTML | Tokens.Tag): string {
      return escapeHtml(text);
    },
    link(this: Renderer, token: Tokens.Link): string {
      return Renderer.prototype.link.call(this, token).replace(/^<a /, '<a target="_blank" rel="noopener noreferrer" ');
    },
    checkbox({ checked }: Tokens.Checkbox): string {
      return `<i class="bi ${checked ? 'bi-check-square' : 'bi-square'} task-box" aria-hidden="true"></i>`;
    },
  },
});

/** The HTML of a Markdown text. */
export function renderMarkdown(source: string): string {
  return markdown.parse(source, { async: false });
}

/** The words of a Markdown text without its marks, on one line: for a one-line preview. */
export function markdownText(source: string): string {
  const html = renderMarkdown(source).replace(/<br>/g, ' ');
  // An inert document: nothing in it loads or runs.
  const text = new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';
  return text.replace(/\s+/g, ' ').trim();
}

/** Shows a Markdown text. */
@Component({
  selector: 'app-markdown',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="markdown" [innerHTML]="html()"></div>`,
  styleUrl: './markdown.scss',
})
export class Markdown {
  readonly source = input.required<string>();

  protected readonly html = computed(() => renderMarkdown(this.source()));
}

/** `{{ text | markdownText }}`: the words of a Markdown text on one line. */
@Pipe({ name: 'markdownText' })
export class MarkdownTextPipe implements PipeTransform {
  transform(source: string | null | undefined): string {
    return source ? markdownText(source) : '';
  }
}

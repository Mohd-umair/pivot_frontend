import { Directive, inject } from '@angular/core';

import { Lightbox, LightboxItem } from './lightbox';

/** Something on the page that shows images (e.g. one preview gallery). */
export interface LightboxSource {
  /** Host element, used to order sources as they appear on the page. */
  readonly element: Element;
  readonly items: () => readonly LightboxItem[];
}

/**
 * Put `appLightboxScope` on a container so that every preview gallery inside it
 * shares one lightbox: next / previous then walks all images in the container,
 * in page order, not only those of one document.
 */
@Directive({ selector: '[appLightboxScope]', exportAs: 'lightboxScope' })
export class LightboxScope {
  private readonly lightbox = inject(Lightbox);
  private readonly sources = new Set<LightboxSource>();

  /** Returns the function that unregisters the source. */
  register(source: LightboxSource): () => void {
    this.sources.add(source);
    return () => this.sources.delete(source);
  }

  /** All images of the container, in page order. */
  items(): LightboxItem[] {
    return [...this.sources]
      .sort((a, b) =>
        a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
      )
      .flatMap((s) => s.items());
  }

  /** Opens the lightbox on `item` with every image of the container to move through. */
  open(item: LightboxItem): void {
    const all = this.items();
    const start = all.findIndex((i) => i.src === item.src);
    if (start === -1) this.lightbox.open([item]);
    else this.lightbox.open(all, start);
  }
}

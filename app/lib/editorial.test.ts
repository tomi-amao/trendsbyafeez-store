import {describe, expect, it} from 'vitest';
import {
  DEFAULT_EDITORIAL_INTERVAL,
  readEditorialSettings,
  weaveEditorial,
} from './editorial';

describe('readEditorialSettings', () => {
  it('returns an inactive config when no metafields are set', () => {
    expect(readEditorialSettings({})).toEqual({
      pickedImages: [],
      filenamePrefix: null,
      interval: DEFAULT_EDITORIAL_INTERVAL,
      link: null,
    });
  });

  it('reads picked images, skipping non-image files', () => {
    const settings = readEditorialSettings({
      editorialImages: {
        references: {
          nodes: [
            {__typename: 'MediaImage', id: 'gid://shopify/MediaImage/1', image: {url: 'https://cdn/a.jpg', altText: 'A'}},
            {__typename: 'Video', id: 'gid://shopify/Video/2'},
            {__typename: 'MediaImage', id: 'gid://shopify/MediaImage/3', image: {url: 'https://cdn/b.jpg'}},
          ],
        },
      },
    });
    expect(settings.pickedImages).toEqual([
      {id: 'gid://shopify/MediaImage/1', url: 'https://cdn/a.jpg', alt: 'A'},
      {id: 'gid://shopify/MediaImage/3', url: 'https://cdn/b.jpg', alt: null},
    ]);
  });

  it('reads the prefix, interval and link', () => {
    const settings = readEditorialSettings({
      editorialPrefix: {value: ' EDITORIAL_SS27_ '},
      editorialInterval: {value: '6'},
      editorialLink: {value: '/collections/ss27'},
    });
    expect(settings.filenamePrefix).toBe('EDITORIAL_SS27_');
    expect(settings.interval).toBe(6);
    expect(settings.link).toBe('/collections/ss27');
  });

  it('clamps or defaults bad intervals', () => {
    expect(readEditorialSettings({editorialInterval: {value: '0'}}).interval).toBe(2);
    expect(readEditorialSettings({editorialInterval: {value: '999'}}).interval).toBe(24);
    expect(readEditorialSettings({editorialInterval: {value: 'abc'}}).interval).toBe(
      DEFAULT_EDITORIAL_INTERVAL,
    );
  });

  it('only accepts on-site paths and http(s) links', () => {
    expect(readEditorialSettings({editorialLink: {value: 'https://example.com/x'}}).link).toBe(
      'https://example.com/x',
    );
    expect(readEditorialSettings({editorialLink: {value: 'javascript:alert(1)'}}).link).toBeNull();
    expect(readEditorialSettings({editorialLink: {value: '//evil.example'}}).link).toBeNull();
  });
});

describe('weaveEditorial', () => {
  const products = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];

  it('returns only products when there are no images', () => {
    expect(weaveEditorial(products, 0, 4).every((item) => item.type === 'product')).toBe(true);
  });

  it('inserts a slot after every N products, not at the start or end', () => {
    const types = weaveEditorial(products, 3, 4).map((item) =>
      item.type === 'product' ? item.product : `E${item.editorialIndex}`,
    );
    expect(types).toEqual(['a', 'b', 'c', 'd', 'E0', 'e', 'f', 'g', 'h', 'E1', 'i']);
    expect(weaveEditorial(['a', 'b', 'c', 'd'], 3, 4).some((i) => i.type === 'editorial')).toBe(false);
  });
});

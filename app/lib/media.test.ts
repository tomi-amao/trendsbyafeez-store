import {describe, expect, it} from 'vitest';
import {getProductMedia, getStill, pickVideoSource} from './media';

const poster = {url: 'https://cdn.shopify.com/poster.jpg'};
const sources = [
  {url: 'a.m3u8', mimeType: 'application/x-mpegURL', height: 1080},
  {url: '1080.mp4', mimeType: 'video/mp4', height: 1080},
  {url: '480.mp4', mimeType: 'video/mp4', height: 480},
  {url: '720.mp4', mimeType: 'video/mp4', height: 720},
];
const video = {
  __typename: 'Video',
  id: 'v1',
  alt: '',
  previewImage: poster,
  sources,
};

describe('getProductMedia', () => {
  it('returns a video for a product that has no images', () => {
    const [item] = getProductMedia({
      media: {nodes: [video]},
      images: {nodes: []},
      featuredImage: null,
    });
    expect(item.kind).toBe('video');
    expect(getStill(item)?.url).toBe(poster.url);
    if (item.kind === 'video') {
      expect(item.sources.map((s) => s.url)).not.toContain('a.m3u8');
    }
  });

  it('keeps the admin order across types', () => {
    const media = getProductMedia({
      media: {
        nodes: [
          {__typename: 'MediaImage', id: 'i1', image: {url: 'one.jpg'}},
          video,
          {
            __typename: 'ExternalVideo',
            id: 'e1',
            embedUrl: 'https://www.youtube.com/embed/x',
            previewImage: poster,
          },
        ],
      },
    });
    expect(media.map((m) => m.kind)).toEqual(['image', 'video', 'embed']);
  });

  it('shows the preview still for a 3D model', () => {
    const [item] = getProductMedia({
      media: {
        nodes: [{__typename: 'Model3d', id: 'm1', previewImage: poster}],
      },
    });
    expect(item.kind).toBe('image');
  });

  it('falls back to images, then the featured image', () => {
    expect(getProductMedia({images: {nodes: [{url: 'a'}]}})).toHaveLength(1);
    expect(getProductMedia({featuredImage: {url: 'a'}})).toHaveLength(1);
    expect(getProductMedia(null)).toEqual([]);
  });
});

describe('pickVideoSource', () => {
  it('picks the smallest source that is big enough', () => {
    const mp4 = sources.filter((s) => s.mimeType === 'video/mp4');
    expect(pickVideoSource(mp4, 700)?.url).toBe('720.mp4');
    expect(pickVideoSource(mp4, 2000)?.url).toBe('1080.mp4');
  });
});

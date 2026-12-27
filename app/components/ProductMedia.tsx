import {useEffect, useRef, useState} from 'react';
import {Image} from '@shopify/hydrogen';
import {
  pickVideoSource,
  type ProductMediaItem,
  type VideoSource,
  type MediaStill,
} from '~/lib/media';

/**
 * Muted, looping video that behaves like a moving product photo. It only
 * downloads and plays while on screen. For people who have asked for reduced
 * motion it doesn't autoplay: it shows controls, or just the poster where
 * `allowControls` is off.
 */
function ProductVideo({
  sources,
  poster,
  label,
  className,
  height,
  allowControls,
}: {
  sources: VideoSource[];
  poster: MediaStill | null;
  label: string;
  className?: string;
  height: number;
  allowControls: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const source = pickVideoSource(sources, height);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setReducedMotion(true);
      return;
    }
    // React doesn't reliably set `muted`, and browsers block unmuted autoplay
    video.muted = true;
    const observer = new IntersectionObserver(([entry]) => {
      // play() rejects when blocked (e.g. low power mode); the poster stays up
      if (entry.isIntersecting) video.play().catch(() => {});
      else video.pause();
    });
    observer.observe(video);
    return () => observer.disconnect();
  }, [source?.url]);

  if (!source) return null;

  const posterUrl = poster
    ? `${poster.url}${poster.url.includes('?') ? '&' : '?'}width=${height}`
    : undefined;

  return (
    <video
      ref={ref}
      key={source.url}
      className={className}
      src={source.url}
      poster={posterUrl}
      aria-label={label}
      controls={allowControls && reducedMotion}
      muted
      loop
      playsInline
      preload="none"
    />
  );
}

export function ProductMedia({
  media,
  alt,
  sizes,
  loading,
  className,
  aspectRatio,
  videoHeight = 1080,
  stillOnly = false,
  allowControls = true,
}: {
  media: ProductMediaItem;
  /** Used when the media has no alt text of its own. */
  alt: string;
  sizes: string;
  loading?: 'eager' | 'lazy';
  className?: string;
  aspectRatio?: string;
  videoHeight?: number;
  /** Show the image or poster only — for thumbnails and hover swaps. */
  stillOnly?: boolean;
  /** Turn off inside a link, where a press on the controls would follow it. */
  allowControls?: boolean;
}) {
  if (!stillOnly && media.kind === 'video') {
    return (
      <ProductVideo
        sources={media.sources}
        poster={media.poster}
        label={media.alt || alt}
        className={className}
        height={videoHeight}
        allowControls={allowControls}
      />
    );
  }

  if (!stillOnly && media.kind === 'embed') {
    return (
      <iframe
        className={`product-media-embed${className ? ` ${className}` : ''}`}
        src={media.embedUrl}
        title={media.alt || alt}
        loading="lazy"
        allow="encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
      />
    );
  }

  const still = media.kind === 'image' ? media.image : media.poster;
  if (!still) return null;

  return (
    <Image
      className={className}
      alt={still.altText || alt}
      aspectRatio={aspectRatio}
      data={still}
      loading={loading}
      sizes={sizes}
    />
  );
}

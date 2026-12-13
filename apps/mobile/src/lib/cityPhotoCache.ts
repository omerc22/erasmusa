import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { normalizeCitySlug } from '@erasmus/shared';
import { apiClient } from './api';

export interface ResolvedCityPhoto {
  readonly uri: string | null;
  readonly photographer: string | null;
  readonly source: 'local_cache' | 'remote_static' | 'placeholder';
}

const CITY_PHOTOS_SUBDIR = 'city-photos/';

function resolveAbsoluteStaticUrl(
  baseUrl: string,
  imageUrl: string,
): string {
  if (/^https?:\/\//i.test(imageUrl)) {
    return imageUrl;
  }
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const normalizedPath = imageUrl.startsWith('/') ? imageUrl : `/${imageUrl}`;
  return `${normalizedBase}${normalizedPath}`;
}

/**
 * Resolves a city's landscape photo using local device storage (`expo-file-system`)
 * on iOS/Android so each city image is downloaded at most once and loaded from
 * `file://` with zero network traffic thereafter.
 *
 * - Native (iOS / Android): checks `{documentDirectory}/city-photos/{slug}.jpg` first.
 * - Web: uses the backend immutable static route `/static/city-photos/{slug}.jpg`.
 * - Fallback: returns `{ uri: null, source: 'placeholder' }` so callers render the
 *   bundled local placeholder image cleanly.
 */
export async function resolveCityPhoto(
  city: string | null | undefined,
): Promise<ResolvedCityPhoto> {
  if (typeof city !== 'string' || city.trim().length === 0) {
    return { uri: null, photographer: null, source: 'placeholder' };
  }

  const slug = normalizeCitySlug(city);
  if (slug === null) {
    return { uri: null, photographer: null, source: 'placeholder' };
  }

  const isNative = Platform.OS !== 'web';
  const baseDir = isNative ? FileSystem.documentDirectory : null;
  const cacheDir = baseDir ? `${baseDir}${CITY_PHOTOS_SUBDIR}` : null;
  const localFileUri = cacheDir ? `${cacheDir}${slug}.jpg` : null;

  if (localFileUri !== null) {
    try {
      const info = await FileSystem.getInfoAsync(localFileUri);
      if (info.exists && !info.isDirectory) {
        return {
          uri: localFileUri,
          photographer: null,
          source: 'local_cache',
        };
      }
    } catch {
      // Proceed to backend fetch if local stat check fails.
    }
  }

  try {
    const metadata = await apiClient.getCityPhoto(city);
    if (metadata.isPlaceholder || metadata.imageUrl === null) {
      return { uri: null, photographer: null, source: 'placeholder' };
    }

    const absoluteUrl = resolveAbsoluteStaticUrl(
      apiClient.getBaseUrl(),
      metadata.imageUrl,
    );

    if (cacheDir !== null && localFileUri !== null) {
      try {
        await FileSystem.makeDirectoryAsync(cacheDir, { intermediates: true });
        const downloaded = await FileSystem.downloadAsync(
          absoluteUrl,
          localFileUri,
        );
        if (downloaded.status >= 200 && downloaded.status < 300) {
          return {
            uri: downloaded.uri,
            photographer: metadata.photographer,
            source: 'local_cache',
          };
        }
      } catch {
        // Fall back to remote static URL if local download fails.
      }
    }

    return {
      uri: absoluteUrl,
      photographer: metadata.photographer,
      source: 'remote_static',
    };
  } catch {
    return { uri: null, photographer: null, source: 'placeholder' };
  }
}

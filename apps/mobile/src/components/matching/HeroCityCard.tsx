import { useEffect, useState } from 'react';
import {
  Image,
  StyleSheet,
  Text,
  useColorScheme,
  View,
  type ImageSourcePropType,
} from 'react-native';
import { GraduationCap, MapPin } from 'lucide-react-native';
import { useAppTranslation } from '../../i18n';
import { resolveCityPhoto } from '../../lib/cityPhotoCache';
import {
  borderWidth,
  getCardElevation,
  getPalette,
  radius,
  spacing,
  typography,
} from '../../theme/tokens';
import { SkeletonBlock } from '../ui/SkeletonBlock';

// Bundled local fallback image when offline or when Pexels is not configured.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const LOCAL_CITY_PLACEHOLDER = require('../../../assets/city-placeholder.png') as ImageSourcePropType;

export interface HeroCityCardProps {
  readonly city: string | null | undefined;
  readonly universityName: string | null | undefined;
  readonly role: 'incoming' | 'local_buddy';
  readonly loadingOverview?: boolean;
}

export function HeroCityCard({
  city,
  universityName,
  role,
  loadingOverview = false,
}: HeroCityCardProps) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = getPalette(scheme);
  const elevation = getCardElevation(scheme);
  const { t } = useAppTranslation();

  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photographer, setPhotographer] = useState<string | null>(null);
  const [photoLoading, setPhotoLoading] = useState(true);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setImageFailed(false);

    if (!city || city.trim().length === 0) {
      setPhotoUri(null);
      setPhotographer(null);
      setPhotoLoading(false);
      return undefined;
    }

    setPhotoLoading(true);
    void resolveCityPhoto(city).then((resolved) => {
      if (cancelled) {
        return;
      }
      setPhotoUri(resolved.uri);
      setPhotographer(resolved.photographer);
      setPhotoLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [city]);

  if (loadingOverview || photoLoading) {
    return (
      <View
        accessibilityLabel={t('matching.heroLoadingLabel')}
        style={[
          styles.skeletonWrap,
          elevation,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
        testID="hero-city-card-skeleton"
      >
        <SkeletonBlock widthPercent="100%" height={176} rounded="card" />
      </View>
    );
  }

  const displayCity =
    city && city.trim().length > 0 ? city.trim() : t('matching.targetCityEmpty');
  const imageSource: ImageSourcePropType =
    photoUri !== null && !imageFailed
      ? { uri: photoUri }
      : LOCAL_CITY_PLACEHOLDER;

  return (
    <View
      style={[
        styles.card,
        elevation,
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}
      testID="hero-city-card"
    >
      <Image
        accessibilityLabel={displayCity}
        onError={() => setImageFailed(true)}
        resizeMode="cover"
        source={imageSource}
        style={styles.image}
      />

      <View style={styles.scrim}>
        <View style={styles.topRow}>
          <View
            style={[
              styles.roleTag,
              { backgroundColor: theme.amberTint },
            ]}
          >
            <MapPin size={13} strokeWidth={2} color={theme.amber} />
            <Text style={[styles.roleTagText, { color: theme.amber }]}>
              {role === 'incoming'
                ? t('matching.heroArrivalTag')
                : t('matching.heroHostCityTag')}
            </Text>
          </View>
        </View>

        <View style={styles.bottomContent}>
          <Text numberOfLines={1} style={styles.cityTitle}>
            {displayCity}
          </Text>

          {universityName ? (
            <View style={styles.universityRow}>
              <GraduationCap size={15} strokeWidth={1.75} color="#EDF2F7" />
              <Text numberOfLines={1} style={styles.universityText}>
                {universityName}
              </Text>
            </View>
          ) : null}

          {photographer && !imageFailed ? (
            <Text numberOfLines={1} style={styles.creditText}>
              {t('matching.heroPhotoCredit', { photographer })}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  skeletonWrap: {
    borderRadius: radius.hero,
    borderWidth: borderWidth.hairline,
    overflow: 'hidden',
  },
  card: {
    height: 176,
    borderRadius: radius.hero,
    borderWidth: borderWidth.hairline,
    overflow: 'hidden',
    position: 'relative',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  scrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(15, 27, 45, 0.50)',
    padding: spacing[4],
    justifyContent: 'space-between',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  roleTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing[3],
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  roleTagText: {
    ...typography.caption,
    fontSize: 12,
    fontWeight: '600',
  },
  bottomContent: {
    gap: 4,
  },
  cityTitle: {
    ...typography.h2,
    fontSize: 22,
    lineHeight: 28,
    color: '#FFFFFF',
  },
  universityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  universityText: {
    ...typography.bodySmall,
    color: '#EDF2F7',
    fontWeight: '500',
    flexShrink: 1,
  },
  creditText: {
    ...typography.caption,
    fontSize: 11,
    color: 'rgba(237, 242, 247, 0.78)',
    marginTop: 2,
  },
});

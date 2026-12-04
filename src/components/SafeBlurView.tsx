import React, { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { BlurView, BlurViewProps } from 'expo-blur';

/**
 * Workaround for expo-blur ~58.0.6 Android initialization race:
 * On frame 1, `BlurView` mounts with `blurTargetId: undefined` while
 * `blurMethod` is already set, causing `ExpoBlurView.kt` to disable blur and
 * set an opaque fallback background color that never clears once `blurTargetId` binds.
 * Starting with `'none'` and flipping to the requested `blurMethod` after
 * `blurTarget` attaches ensures `setBlurMethod` enables real blur cleanly.
 */
export const SafeBlurView: React.FC<BlurViewProps> = ({
  blurMethod = 'none',
  blurTarget,
  ...rest
}) => {
  const needsDeferredEnable =
    Platform.OS === 'android' &&
    Boolean(blurTarget) &&
    (blurMethod === 'dimezisBlurView' || blurMethod === 'dimezisBlurViewSdk31Plus');

  const [targetReady, setTargetReady] = useState<boolean>(
    () => !needsDeferredEnable || Boolean(blurTarget?.current)
  );
  const [mountKey, setMountKey] = useState<number>(0);
  const [activeMethod, setActiveMethod] = useState<BlurViewProps['blurMethod']>(
    needsDeferredEnable ? 'none' : blurMethod
  );

  useEffect(() => {
    if (!needsDeferredEnable) {
      setTargetReady(true);
      setActiveMethod(blurMethod);
      return;
    }

    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let innerRafId: number | null = null;

    const enableBlur = () => {
      if (cancelled) return;
      setTargetReady(prevReady => {
        if (!prevReady) {
          setMountKey(k => k + 1);
        }
        return true;
      });
      innerRafId = requestAnimationFrame(() => {
        if (!cancelled) {
          setActiveMethod(blurMethod);
        }
      });
    };

    const tryEnable = () => {
      if (cancelled) return;
      if (blurTarget?.current) {
        enableBlur();
        return;
      }
      attempts += 1;
      if (attempts <= 12) {
        timer = setTimeout(tryEnable, 40);
      }
    };

    const rafId = requestAnimationFrame(tryEnable);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (innerRafId !== null) cancelAnimationFrame(innerRafId);
      if (timer) clearTimeout(timer);
    };
  }, [needsDeferredEnable, blurMethod, blurTarget]);

  if (needsDeferredEnable && !targetReady) {
    return null;
  }

  return <BlurView key={mountKey} {...rest} blurTarget={blurTarget} blurMethod={activeMethod} />;
};

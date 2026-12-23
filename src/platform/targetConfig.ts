declare const __MTF3D_BUILD_TARGET__: string | undefined;

export type PlatformBuildTarget = 'standard' | 'crazygames';

export interface PlatformTargetConfig {
  readonly target: PlatformBuildTarget;
  readonly enableSupportWidget: boolean;
  readonly allowExit: boolean;
  readonly enableCrazyGamesSdk: boolean;
  readonly useWebControlsCopy: boolean;
  readonly enableIframeInputGuards: boolean;
}

export function createPlatformTargetConfig(
  target: PlatformBuildTarget,
): PlatformTargetConfig {
  if (target === 'crazygames') {
    return {
      target: 'crazygames',
      enableSupportWidget: false,
      allowExit: false,
      enableCrazyGamesSdk: true,
      useWebControlsCopy: true,
      enableIframeInputGuards: true,
    };
  }

  return {
    target: 'standard',
    enableSupportWidget: true,
    allowExit: true,
    enableCrazyGamesSdk: false,
    useWebControlsCopy: false,
    enableIframeInputGuards: false,
  };
}

export function getPlatformTargetConfig(): PlatformTargetConfig {
  const buildTarget: PlatformBuildTarget =
    typeof __MTF3D_BUILD_TARGET__ !== 'undefined' &&
    __MTF3D_BUILD_TARGET__ === 'crazygames'
      ? 'crazygames'
      : 'standard';
  return createPlatformTargetConfig(buildTarget);
}

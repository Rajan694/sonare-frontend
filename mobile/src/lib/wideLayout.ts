import { useWindowDimensions } from 'react-native';

/**
 * Tablets (600 dp and wider; phones are held in portrait): navigation moves to a rail on the
 * left, and screens keep a readable width in the middle instead of stretching edge to edge.
 */
export const WIDE_MIN_DP = 600;
/** The navigation rail's width. */
export const RAIL_WIDTH = 88;
/** The widest a screen's content gets beside the rail. */
export const CONTENT_MAX_WIDTH = 720;

export const useWideLayout = (): boolean => useWindowDimensions().width >= WIDE_MIN_DP;

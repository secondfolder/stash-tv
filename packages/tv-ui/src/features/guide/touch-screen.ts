/**
 * Whether the device has a touch screen, whatever's being used right now. Not `(any-pointer: coarse)`, nor what the last
 * press was: neither tells a finger from everything else that isn't a mouse, and a pen can't swipe.
 */
export const hasTouchScreen = () => navigator.maxTouchPoints > 0;

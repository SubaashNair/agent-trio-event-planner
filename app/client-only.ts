// Shared by useSyncExternalStore readers of browser-only values that never change after load.
export const noSubscribe = () => () => {};

import type { ComponentType } from 'react';
import WaitUnion from './WaitUnion';

// <figure data-widget="name"> in a page mounts WIDGETS[name] with the figure's data-* attributes.
export const WIDGETS: Record<string, ComponentType<{ data: Record<string, string> }>> = {
  'wait-union': WaitUnion,
};

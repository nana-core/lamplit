import {useEffect} from 'react';

export type Theme = 'white';

export function applyTheme(_t: Theme = 'white') { document.documentElement.dataset.shell = 'white'; }

export function useTheme(): [Theme] {
  useEffect(() => { applyTheme(); }, []);
  return ['white'];
}

export const isWhite = () => true;

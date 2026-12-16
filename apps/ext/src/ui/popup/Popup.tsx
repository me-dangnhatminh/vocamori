import { useLayoutEffect, useState } from 'react';
import '@lingora/ui/styles.css';
import '@lingora/learning-ui/styles.css';
import '../study.css';
import './styles.css';
import { mountPopup } from './controller';
import { PopupLookupResult, type PopupLookupResultProps } from './PopupLookupResult';
import { PopupMarkup } from './PopupMarkup';

export function Popup() {
  const [lookup, setLookup] = useState<PopupLookupResultProps | null>(null);
  useLayoutEffect(() => mountPopup(setLookup), []);
  return <PopupMarkup lookupResult={lookup && <PopupLookupResult {...lookup} />} />;
}

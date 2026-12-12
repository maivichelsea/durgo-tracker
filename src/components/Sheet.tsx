import type { ReactNode } from 'react';
import { useIsMobile } from '../lib/useMediaQuery';
import { BottomSheet, Modal } from './ui';

interface Props {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

/** Hoja inferior en el teléfono, modal en pantallas grandes (igual que en Argumeter). */
export function ResponsiveSheet(props: Props) {
  const mobile = useIsMobile();
  return mobile ? <BottomSheet {...props} /> : <Modal {...props} />;
}

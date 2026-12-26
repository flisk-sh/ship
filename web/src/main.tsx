import portal from '../portal.config.tsx';
import { openPortal } from '../kit/Portal.tsx';
import { arrive } from './arrive.ts';

arrive();
openPortal(portal);

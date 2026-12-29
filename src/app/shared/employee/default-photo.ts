import { ContractType } from './employee-status';

/**
 * The drawing shown until somebody has a photo of their own: a white helmet for
 * staff, a yellow helmet and vest for everybody else. Files: public/people/.
 */
export function defaultPhoto(contract?: ContractType | null): string {
  return contract === 'STAFF' ? 'people/default-staff.svg' : 'people/default-labour.svg';
}

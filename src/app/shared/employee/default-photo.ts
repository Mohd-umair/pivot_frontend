import { ContractType } from './employee-status';

/** What decides the drawing: the contract, and where the person works. */
export interface PhotoOf {
  readonly contract_type?: ContractType | null;
  readonly project?: { readonly group?: 'department' | 'project' } | null;
}

/** Staff of a department (Head Office, Finance...) work in an office, not on a site. */
export function worksInOffice(person: PhotoOf | null | undefined): boolean {
  return person?.contract_type === 'STAFF' && person.project?.group === 'department';
}

/**
 * The drawing shown until somebody has a photo of their own: a suit and tie for
 * staff of a department, a white helmet for staff on a site, a yellow helmet and
 * vest for everybody else. Files: public/people/.
 */
export function defaultPhoto(contract?: ContractType | null, office = false): string {
  if (contract !== 'STAFF') return 'people/default-labour.svg';
  return office ? 'people/default-office.svg' : 'people/default-staff.svg';
}

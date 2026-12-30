import { defaultPhoto, worksInOffice } from './default-photo';

describe('defaultPhoto', () => {
  it('has one drawing for staff and one for everybody else', () => {
    expect(defaultPhoto('STAFF')).toBe('people/default-staff.svg');
    expect(defaultPhoto('LABOUR')).toBe('people/default-labour.svg');
    expect(defaultPhoto()).toBe('people/default-labour.svg');
  });

  it('gives staff of a department a suit and tie, and nobody else', () => {
    expect(defaultPhoto('STAFF', true)).toBe('people/default-office.svg');
    expect(defaultPhoto('LABOUR', true)).toBe('people/default-labour.svg');
    expect(defaultPhoto(null, true)).toBe('people/default-labour.svg');
  });
});

describe('worksInOffice', () => {
  it('is true only for staff whose project is a department', () => {
    expect(worksInOffice({ contract_type: 'STAFF', project: { group: 'department' } })).toBe(true);
    expect(worksInOffice({ contract_type: 'STAFF', project: { group: 'project' } })).toBe(false);
    expect(worksInOffice({ contract_type: 'LABOUR', project: { group: 'department' } })).toBe(
      false,
    );
    // A list that does not say what the project is, or somebody without a project: the helmet stays.
    expect(worksInOffice({ contract_type: 'STAFF', project: {} })).toBe(false);
    expect(worksInOffice({ contract_type: 'STAFF', project: null })).toBe(false);
    expect(worksInOffice(null)).toBe(false);
  });
});

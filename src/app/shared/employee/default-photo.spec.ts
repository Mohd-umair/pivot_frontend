import { defaultPhoto } from './default-photo';

describe('defaultPhoto', () => {
  it('has one drawing for staff and one for everybody else', () => {
    expect(defaultPhoto('STAFF')).toBe('people/default-staff.svg');
    expect(defaultPhoto('LABOUR')).toBe('people/default-labour.svg');
    expect(defaultPhoto()).toBe('people/default-labour.svg');
  });
});

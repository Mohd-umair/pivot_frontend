import { matchesSearch } from './select-search.directive';

describe('matchesSearch', () => {
  it('matches anywhere in the label, ignoring case', () => {
    expect(matchesSearch('P172C · Saadiyat Villas', 'saad')).toBe(true);
    expect(matchesSearch('Steel Fixer', 'FIX')).toBe(true);
  });

  it('ignores accents and surrounding spaces', () => {
    expect(matchesSearch('Côte d’Ivoire', ' cote ')).toBe(true);
  });

  it('rejects labels without the text', () => {
    expect(matchesSearch('Electrician', 'plumb')).toBe(false);
  });
});

import { acceptFor, fileIcon, fileSize, uploadProblem } from './files.models';

function file(name: string, type: string, bytes: number): File {
  return new File([new Uint8Array(bytes)], name, { type });
}

describe('uploadProblem', () => {
  it('accepts PDF, JPG and PNG documents up to 5 MB', () => {
    expect(uploadProblem(file('id.pdf', 'application/pdf', 1000), 'identity_document')).toBeNull();
    expect(uploadProblem(file('c.jpg', 'image/jpeg', 1000), 'certificate')).toBeNull();
    expect(
      uploadProblem(file('r.png', 'image/png', 5 * 1024 * 1024), 'health_register'),
    ).toBeNull();
  });

  it('refuses other types, empty files and anything over 5 MB', () => {
    expect(uploadProblem(file('a.exe', 'application/x-msdownload', 10), 'certificate')).toBe(
      'Choose a PDF, JPG or PNG file.',
    );
    expect(
      uploadProblem(file('big.pdf', 'application/pdf', 5 * 1024 * 1024 + 1), 'certificate'),
    ).toBe('The file is larger than 5 MB.');
    expect(uploadProblem(file('e.pdf', 'application/pdf', 0), 'certificate')).toBe(
      'The file is empty.',
    );
  });

  it('takes only images as a photo', () => {
    expect(uploadProblem(file('me.pdf', 'application/pdf', 10), 'photo')).toBe(
      'Choose a JPG or PNG photo.',
    );
    expect(uploadProblem(file('me.jpg', 'image/jpeg', 10), 'photo')).toBeNull();
    expect(acceptFor('photo')).toBe('.jpg,.jpeg,.png');
    expect(acceptFor('certificate')).toBe('.pdf,.jpg,.jpeg,.png');
  });

  it('can restrict identity document uploads to images', () => {
    expect(
      uploadProblem(file('passport.pdf', 'application/pdf', 10), 'identity_document', true),
    ).toBe('Choose a JPG or PNG image.');
    expect(
      uploadProblem(file('passport.png', 'image/png', 10), 'identity_document', true),
    ).toBeNull();
    expect(acceptFor('identity_document', true)).toBe('.jpg,.jpeg,.png');
  });
});

describe('file display helpers', () => {
  it('formats sizes and picks an icon', () => {
    expect(fileSize(512)).toBe('512 B');
    expect(fileSize(2048)).toBe('2 KB');
    expect(fileSize(3.5 * 1024 * 1024)).toBe('3.5 MB');
    expect(fileIcon('application/pdf')).toBe('picture_as_pdf');
    expect(fileIcon('image/png')).toBe('image');
  });
});

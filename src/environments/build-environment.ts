/** Shape shared by every environment.<name>.ts file. */
export interface BuildEnvironment {
  readonly envName: 'development' | 'staging' | 'production';
  readonly production: boolean;
  readonly devTools: boolean;
}

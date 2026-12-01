import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { databaseOptions } from './database.options';

describe('databaseOptions', () => {
  const options = databaseOptions((key) => (key === 'DB_PORT' ? '5432' : key));

  it('registers every migration file once, oldest first', () => {
    // "1797800000000-ChallengeAdoption.ts" exports ChallengeAdoption1797800000000.
    const files = readdirSync(join(__dirname, 'migrations'))
      .filter((file) => /^\d+-\w+\.ts$/.test(file))
      .sort()
      .map((file) => {
        const [, timestamp, name] = /^(\d+)-(\w+)\.ts$/.exec(file)!;
        return `${name}${timestamp}`;
      });
    const registered = (options.migrations as { name: string }[]).map(
      ({ name }) => name,
    );
    expect(files.length).toBeGreaterThan(0);
    expect(registered).toEqual(files);
  });
});

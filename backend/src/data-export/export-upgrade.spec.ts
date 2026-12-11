import { EXPORT_FORMAT_VERSION } from './export-format';
import { upgradeExportFile } from './export-upgrade';

const nudge = {
  enabled: true,
  workHours: [],
  firstNudgeShown: false,
  workStartReminder: true,
};

describe('upgradeExportFile', () => {
  it('lets a current file without the nudges’ own hours follow the Arbeitszeit', () => {
    const file = upgradeExportFile({
      formatVersion: EXPORT_FORMAT_VERSION,
      data: { settings: { nudge } },
    });
    expect(file.data).toEqual({
      settings: { nudge: { ...nudge, nudgeHours: null } },
    });
  });

  it('keeps the nudges’ own hours a file has', () => {
    const nudgeHours = [{ weekday: 'monday', from: '10:00', to: '12:00' }];
    const file = upgradeExportFile({
      formatVersion: EXPORT_FORMAT_VERSION,
      data: { settings: { nudge: { ...nudge, nudgeHours } } },
    });
    expect(file.data).toEqual({
      settings: { nudge: { ...nudge, nudgeHours } },
    });
  });

  it('leaves a file without nudge settings as it is', () => {
    const file = {
      formatVersion: EXPORT_FORMAT_VERSION,
      data: { settings: { nudge: null } },
    };
    expect(upgradeExportFile(file).data).toEqual(file.data);
  });
});

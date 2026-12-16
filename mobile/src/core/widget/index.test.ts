import widget from '../specs/NativePayPlanWidget';
import { syncHomeWidget } from './index';

jest.mock('../specs/NativePayPlanWidget', () => ({
  __esModule: true,
  default: { update: jest.fn(), clear: jest.fn() },
}));

test('widget clears on lock or missing plan, and republishes after unlocking', () => {
  const sync = (locked: boolean, ready: boolean) =>
    syncHomeWidget(locked, ready, 'Today', '₹500', '2 days');
  sync(true, true);
  sync(false, false);
  expect(widget?.update).not.toHaveBeenCalled();
  expect(widget?.clear).toHaveBeenCalledTimes(2);
  sync(false, true);
  sync(false, true);
  expect(widget?.update).toHaveBeenCalledTimes(1);
  sync(true, true);
  sync(false, true);
  expect(widget?.update).toHaveBeenCalledTimes(2);
});

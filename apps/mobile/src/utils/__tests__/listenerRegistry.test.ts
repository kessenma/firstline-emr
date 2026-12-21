import { ListenerRegistry } from '../listenerRegistry';

type Events = {
  onError: (error: Error) => void;
  onConnected: () => void;
};

describe('ListenerRegistry (ST-17)', () => {
  it('calls every listener, not only the last one registered', () => {
    const registry = new ListenerRegistry<Events>();
    const a = jest.fn();
    const b = jest.fn();
    registry.add('onError', a);
    registry.add('onError', b);
    const error = new Error('x');
    registry.emit('onError', error);
    expect(a).toHaveBeenCalledWith(error);
    expect(b).toHaveBeenCalledWith(error);
  });

  it("removing one registration leaves the others' in place", () => {
    const registry = new ListenerRegistry<Events>();
    const a = jest.fn();
    const b = jest.fn();
    const removeA = registry.add('onConnected', a);
    registry.add('onConnected', b);
    removeA();
    registry.emit('onConnected');
    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('the same function registered by two instances stays until both remove it', () => {
    const registry = new ListenerRegistry<Events>();
    const shared = jest.fn();
    const first = registry.add('onConnected', shared);
    registry.add('onConnected', shared);
    first();
    registry.emit('onConnected');
    expect(shared).toHaveBeenCalledTimes(1);
    expect(registry.count('onConnected')).toBe(1);
  });

  it('a listener that throws does not stop the others', () => {
    const registry = new ListenerRegistry<Events>();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const after = jest.fn();
    registry.add('onConnected', () => {
      throw new Error('boom');
    });
    registry.add('onConnected', after);
    registry.emit('onConnected');
    expect(after).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('lists events with listeners and clears them all', () => {
    const registry = new ListenerRegistry<Events>();
    const remove = registry.add('onError', jest.fn());
    registry.add('onConnected', jest.fn());
    remove();
    expect(registry.events()).toEqual(['onConnected']);
    registry.clear();
    expect(registry.events()).toEqual([]);
  });
});

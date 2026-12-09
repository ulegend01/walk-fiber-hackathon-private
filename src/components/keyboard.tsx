import { useEffect, useRef, useState } from 'react';
import { Keyboard, ScrollView, TextInput, type ScrollViewProps } from 'react-native';

/**
 * Drop-in ScrollView for screens with text inputs. Android 15+ edge-to-edge no longer resizes the window for the
 * keyboard, so this adds bottom padding equal to the keyboard height (long forms stay scrollable with the keyboard
 * open) and keeps the focused field above the keyboard, including when focus moves between fields or a multiline
 * field grows. Closing the keyboard removes the padding again.
 */
export function KeyboardAwareScrollView({ children, contentContainerStyle, onScroll, ...rest }: ScrollViewProps) {
  const ref = useRef<ScrollView>(null);
  const offset = useRef(0);
  const [keyboard, setKeyboard] = useState<{ height: number; top: number } | null>(null);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', event => setKeyboard({ height: event.endCoordinates.height, top: event.endCoordinates.screenY }));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(null));
    return () => { show.remove(); hide.remove(); };
  }, []);

  useEffect(() => {
    if (!keyboard) return;
    const reveal = () => {
      const input = TextInput.State.currentlyFocusedInput?.();
      if (!input) return;
      input.measureInWindow((_x, y, _w, height) => {
        const margin = 24;
        const overlap = y + height - (keyboard.top - margin);
        if (overlap > 0) ref.current?.scrollTo({ y: offset.current + overlap, animated: true });
      });
    };
    const first = setTimeout(reveal, 60);
    const watcher = setInterval(reveal, 350); // follows focus changes and growing multiline fields
    return () => { clearTimeout(first); clearInterval(watcher); };
  }, [keyboard]);

  return <ScrollView ref={ref} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" scrollEventThrottle={16}
    onScroll={event => { offset.current = event.nativeEvent.contentOffset.y; onScroll?.(event); }}
    contentContainerStyle={[contentContainerStyle, keyboard ? { paddingBottom: keyboard.height + 40 } : null]} {...rest}>{children}</ScrollView>;
}

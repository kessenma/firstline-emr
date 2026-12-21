// apps/mobile/src/components/insideBottomSheet.ts
// Whether a view sits inside the app's BottomSheet. Its own module so a component that only asks
// (a form footer, the media sheet's add button) doesn't load the sheet library with it.
import React, { useContext } from 'react';

/** Child form components switch from TextInput to BottomSheetTextInput inside a sheet. */
export const InsideBottomSheetContext = React.createContext(false);
export const useInsideBottomSheet = () => useContext(InsideBottomSheetContext);

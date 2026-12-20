// Opens a SessionPicker's menu, given the picker's element, unless it is open already.
// For a dialog where choosing a session is the first thing to do.
const openSessionMenu = picker => {
  if (picker?.getAttribute('aria-expanded') === 'false') picker.click();
};

export default openSessionMenu;

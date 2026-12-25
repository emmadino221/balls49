import { createContext, useContext } from 'react';

// Which connected tools this visitor has. Only these people see links to them; everyone else sees
// predictions and statistics only. The pages themselves still open at their own addresses.
export function toolsOf(session) {
  if (session?.admin) return { betting: true, virtual: true };
  return { betting: Boolean(session?.user?.tools?.betting), virtual: Boolean(session?.user?.tools?.virtual) };
}

const PAGES = { automation: 'betting', 'virtual-automation': 'virtual' };
export const visibleItems = (items, tools) => items.filter(item => !PAGES[item.page] || tools[PAGES[item.page]]);

export const MemberTools = createContext({ betting: false, virtual: false });
export const useMemberTools = () => useContext(MemberTools);

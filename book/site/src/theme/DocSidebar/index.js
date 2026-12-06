// Swizzled with --wrap (DocSidebar: wrap = safe in theme-classic 3.10).
// Puts the search box at the top of the docs sidebar on desktop.
// When the sidebar is collapsed (hideable), only the original renders.
import DocSidebar from '@theme-original/DocSidebar';
import SearchBar from '@theme/SearchBar';

export default function DocSidebarWrapper(props) {
  if (props.isHidden) {
    return <DocSidebar {...props} />;
  }
  return (
    <div className="docbook-sidebar">
      <div className="docbook-sidebar__search">
        <SearchBar />
      </div>
      <DocSidebar {...props} />
    </div>
  );
}

// Swizzled with --wrap (MDXContent: wrap = safe in theme-classic 3.10).
// The home page is the preface (slug '/'): show the banner and chapter list above it.
import MDXContent from '@theme-original/MDXContent';
import {useLocation} from '@docusaurus/router';
import useBaseUrl from '@docusaurus/useBaseUrl';
import HomeBanner from '@site/src/components/HomeBanner';

export default function MDXContentWrapper(props) {
  const {pathname} = useLocation();
  const home = useBaseUrl('/');
  return (
    <>
      {pathname === home && <HomeBanner />}
      <MDXContent {...props} />
    </>
  );
}

// Swizzled with --wrap (MDXContent: wrap = safe in theme-classic 3.10).
// The home page is the preface (slug '/'): banner, then the short preface, then a gallery of every chapter.
import MDXContent from '@theme-original/MDXContent';
import {useLocation} from '@docusaurus/router';
import useBaseUrl from '@docusaurus/useBaseUrl';
import HomeBanner from '@site/src/components/HomeBanner';
import Gallery from '@site/src/components/Gallery';

export default function MDXContentWrapper(props) {
  const {pathname} = useLocation();
  const home = useBaseUrl('/');
  return (
    <>
      {pathname === home && <HomeBanner />}
      <MDXContent {...props} />
      {pathname === home && <Gallery />}
    </>
  );
}

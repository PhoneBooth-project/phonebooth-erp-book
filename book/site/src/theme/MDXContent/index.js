// Swizzled with --wrap (MDXContent: wrap = safe in theme-classic 3.10).
// The home page is the preface (slug '/'): banner, then the short preface, then a gallery of every chapter.
// Every other page: its pictures open in the gallery's pop-up viewer (DocImages).
import MDXContent from '@theme-original/MDXContent';
import {useLocation} from '@docusaurus/router';
import useBaseUrl from '@docusaurus/useBaseUrl';
import HomeBanner from '@site/src/components/HomeBanner';
import Gallery from '@site/src/components/Gallery';
import DocImages from '@site/src/components/DocImages';

export default function MDXContentWrapper(props) {
  const {pathname} = useLocation();
  const home = useBaseUrl('/');
  return (
    <>
      {pathname === home && <HomeBanner />}
      {pathname === home ? <MDXContent {...props} /> : <DocImages><MDXContent {...props} /></DocImages>}
      {pathname === home && <Gallery />}
    </>
  );
}

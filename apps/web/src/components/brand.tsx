import Link from 'next/link';

export function Brand({hi=false}:{hi?:boolean}) {
  return <Link href="/" className="identity">
    <svg width="39" height="39" viewBox="0 0 40 40" aria-hidden="true">
      {[0,90,180,270].map((a,i)=><path key={a} transform={'rotate('+a+' 20 20)'} fill={i%2?'var(--leaf)':'currentColor'} d="M13 2h5a9 9 0 0 1 9 9v2l-7 6-7-6z"/>)}
      <circle cx="20" cy="20" r="3" fill="white"/>
    </svg>
    <span>{hi?'निरामय केयर':'Niramaya Care'}<small>{hi?'अस्पताल':'Hospital'}</small></span>
  </Link>
}

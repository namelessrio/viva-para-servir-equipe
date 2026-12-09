import type {Metadata} from 'next';
import './globals.css';
export const metadata:Metadata={title:'VPS 2.0 · Viva para Servir',description:'Administração do Viva para Servir.',robots:{index:false,follow:false},icons:{icon:'/vps-logo.png',shortcut:'/vps-logo.png',apple:'/vps-logo.png'},manifest:'/manifest.webmanifest'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="pt-BR"><body>{children}</body></html>}

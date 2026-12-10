import { useState } from 'react'
import { useAuth } from '@/hooks/use-auth'
import { useNavigate, Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Building2,
  Eye,
  EyeOff,
  HardHat,
  Lock,
  Mail,
  MailCheck,
  ShieldCheck,
  Wallet,
} from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { supabase } from '@/lib/supabase/client'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const { toast } = useToast()
  const [loading, setLoading] = useState(false)
  const [resending, setResending] = useState(false)
  const [showResend, setShowResend] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      const { error } = await signIn(email.trim(), password)
      if (error) {
        console.error('[Login] Supabase signIn error:', error)
        const message = error.message || (typeof error === 'string' ? error : JSON.stringify(error))
        const lowerMsg = message.toLowerCase()
        const isEmailNotConfirmed = lowerMsg.includes('email not confirmed')
        const isFailedToFetch =
          lowerMsg.includes('failed to fetch') ||
          lowerMsg.includes('network') ||
          lowerMsg.includes('load failed') ||
          lowerMsg.includes('fetch failed')
        const isInvalidCredentials =
          lowerMsg.includes('invalid login credentials') ||
          lowerMsg.includes('invalid credentials') ||
          lowerMsg.includes('invalid grant')

        if (isEmailNotConfirmed) {
          setShowResend(true)
          toast({
            title: 'Email não confirmado',
            description:
              'Sua conta foi criada, mas o email ainda não foi confirmado. Verifique sua caixa de entrada ou reenvie a confirmação.',
            variant: 'destructive',
          })
        } else if (isFailedToFetch) {
          toast({
            title: 'Erro de conexão com o Supabase',
            description: `Não foi possível conectar ao servidor (${message || 'Failed to fetch'}). Verifique a URL do projeto e sua conexão de rede.`,
            variant: 'destructive',
          })
        } else if (isInvalidCredentials) {
          toast({
            title: 'Credenciais inválidas',
            description:
              'Email ou senha incorretos. Verifique os dados digitados e tente novamente.',
            variant: 'destructive',
          })
        } else {
          toast({
            title: 'Erro ao autenticar',
            description: message,
            variant: 'destructive',
          })
        }
      } else {
        toast({
          title: 'Login realizado com sucesso!',
          description: 'Acessando o sistema...',
        })
        navigate('/')
      }
    } catch (err: any) {
      console.error('[Login] Unexpected exception during login:', err)
      toast({
        title: 'Erro inesperado',
        description: err?.message || 'Ocorreu um erro ao processar o login.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  const handleResend = async () => {
    if (!email) {
      toast({
        title: 'Informe seu email',
        description: 'Preencha o campo de email para reenviar a confirmação.',
        variant: 'destructive',
      })
      return
    }
    setResending(true)
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: `${window.location.origin}/` },
    })
    setResending(false)
    if (error) {
      console.error('[Login] Supabase resend error:', error)
      const msg = error.message || ''
      const lower = msg.toLowerCase()
      if (lower.includes('failed to fetch')) {
        toast({
          title: 'Erro de conexão',
          description: `Não foi possível contatar o Supabase para reenviar o email (${msg || 'Network error'}).`,
          variant: 'destructive',
        })
      } else {
        toast({
          title: 'Não foi possível reenviar',
          description: msg,
          variant: 'destructive',
        })
      }
    } else {
      toast({
        title: 'Email reenviado',
        description: `Enviamos um novo email de confirmação para ${email}.`,
      })
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Painel de marca */}
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-slate-900 via-slate-800 to-primary/80 lg:flex lg:flex-col lg:justify-between p-12 text-white">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(white 1px, transparent 1px), linear-gradient(90deg, white 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />
        <div className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-primary/30 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20 backdrop-blur">
            <Building2 className="h-6 w-6" />
          </div>
          <span className="text-xl font-semibold tracking-tight">FolhaTech</span>
        </div>
        <div className="relative max-w-md space-y-8">
          <div className="space-y-3">
            <h2 className="text-4xl font-bold leading-tight tracking-tight">
              Gestão de obras simples, do canteiro ao financeiro.
            </h2>
            <p className="text-white/70">
              Acompanhe equipes, fornecedores, materiais e pagamentos em um só lugar.
            </p>
          </div>
          <ul className="space-y-3 text-sm text-white/80">
            {[
              { icon: HardHat, text: 'Planner, diário de obra e equipes' },
              { icon: Wallet, text: 'Pagamentos de prestadores e fornecedores' },
              { icon: ShieldCheck, text: 'Acesso por perfil, cada um vê o que é seu' },
            ].map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/15">
                  <Icon className="h-4 w-4" />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-white/50">Versão v{__APP_VERSION__}</p>
      </div>

      {/* Formulário */}
      <div className="flex flex-col items-center justify-center bg-background p-6 sm:p-10">
        <div className="w-full max-w-sm space-y-8">
          <div className="space-y-2">
            <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 lg:hidden">
              <Building2 className="h-6 w-6 text-primary" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight">Bem-vindo de volta</h1>
            <p className="text-sm text-muted-foreground">
              Entre com suas credenciais para acessar o painel.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="email"
                  type="email"
                  placeholder="voce@empresa.com"
                  className="h-11 pl-9"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Senha</Label>
                <Link
                  to="/forgot-password"
                  className="text-sm font-medium text-primary hover:underline"
                >
                  Esqueceu a senha?
                </Link>
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Sua senha"
                  className="h-11 pl-9 pr-10"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <Button type="submit" className="h-11 w-full text-base font-medium" disabled={loading}>
              {loading ? 'Autenticando...' : 'Acessar sistema'}
            </Button>
          </form>

          {showResend && (
            <Button
              type="button"
              variant="outline"
              className="h-11 w-full text-base font-medium"
              disabled={resending}
              onClick={handleResend}
            >
              <MailCheck className="mr-2 h-4 w-4" />
              {resending ? 'Enviando...' : 'Reenviar email de confirmação'}
            </Button>
          )}

          <p className="border-t pt-6 text-center text-sm text-muted-foreground">
            O cadastro é feito por um administrador. Peça o seu acesso.
          </p>
          <p className="text-center text-xs text-muted-foreground lg:hidden">
            Versão v{__APP_VERSION__}
          </p>
        </div>
      </div>
    </div>
  )
}

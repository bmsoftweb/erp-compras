import nodemailer from 'nodemailer';
import { masterPool as pool } from './db.js';
import { falha } from './http.js';

/**
 * E-mail pelo SMTP da filial, gravado no BM-Master (sys_empresas_smtp: Grupos › Empresas › Configurações › E-mail).
 * Conta 'compras' da filial ou, sem ela, a 'padrao'. O compras só lê. Transporte igual ao server/nfe/email.ts do erp-nfe.
 */

interface Smtp { host: string; porta: number; usuario: string | null; senha: string | null; remetente: string | null; responder_para: string | null; usa_ssl: number; usa_tls: number }

/** SMTP da filial; falha com codigo 'sem_smtp' quando não há (a tela cai no programa de e-mail) */
export async function smtpDa(empresa: number): Promise<Smtp> {
  const [[s]]: any = await pool.query(
    `SELECT host, porta, usuario, senha, remetente, responder_para, usa_ssl, usa_tls FROM sys_empresas_smtp
      WHERE empresa_id = ? AND finalidade IN ('compras', 'padrao') ORDER BY finalidade = 'padrao' LIMIT 1`,
    [empresa],
  );
  if (!s?.host) falha('O envio de e-mail não está configurado: grave o servidor SMTP da empresa no BM-Master (Grupos › Empresas › Configurações › E-mail).', 409, 'sem_smtp');
  return s;
}

export async function enviarEmail(s: Smtp, m: { para: string; assunto: string; texto: string; responderPara?: string | null }) {
  const porta = Number(s.porta) || (s.usa_ssl ? 465 : 587);
  const transporte = nodemailer.createTransport({
    host: s.host,
    port: porta,
    secure: !!s.usa_ssl || porta === 465,
    requireTLS: !!s.usa_tls && !s.usa_ssl,
    auth: s.usuario ? { user: s.usuario, pass: s.senha ?? '' } : undefined,
    connectionTimeout: 15_000,
  });
  try {
    await transporte.sendMail({ from: s.remetente || s.usuario || undefined, to: m.para, replyTo: m.responderPara || s.responder_para || undefined, subject: m.assunto, text: m.texto });
  } catch (e: any) {
    falha(`O servidor de e-mail recusou o envio: ${e?.message ?? e}`, 502);
  }
}

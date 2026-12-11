<?php

/**
 * Plugin DashSupervisao - Controle de acesso
 *
 * Ponto único da regra "quem pode ver o dashboard":
 *   interface padrão (central) E direito de perfil "Dashboard Supervisão > Ler".
 * Usado por: hook.php (menu), front/dashboard.php (página), ajax/dashboard.php (API).
 */
class PluginDashsupervisaoAccess
{
    private static ?bool $cache = null;

    public static function canView(): bool
    {
        if (self::$cache !== null) {
            return self::$cache;
        }

        if ((int) Session::getLoginUserID() <= 0) {
            return false; // não cacheia: sessão pode ainda não estar pronta
        }

        // Perfil com interface simplificada (helpdesk) nunca vê o dashboard
        if (Session::getCurrentInterface() !== 'central') {
            return self::$cache = false;
        }

        return self::$cache = Session::haveRight(PluginDashsupervisaoProfile::RIGHT_NAME, READ);
    }
}

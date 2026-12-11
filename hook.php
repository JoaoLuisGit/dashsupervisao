<?php

/**
 * Plugin DashSupervisao - Hook functions
 */

/**
 * Instalação/atualização — cria o direito de perfil "plugin_dashsupervisao_dashboard"
 */
function plugin_dashsupervisao_install()
{
    PluginDashsupervisaoProfile::install();
    return true;
}

function plugin_dashsupervisao_uninstall()
{
    PluginDashsupervisaoProfile::uninstall();
    return true;
}

/**
 * Adiciona o Dashboard em Assistência, apenas para quem tem acesso
 */
function plugin_dashsupervisao_redefine_menus($menus)
{
    global $CFG_GLPI;

    if (!PluginDashsupervisaoAccess::canView()) {
        return $menus;
    }

    $menus['helpdesk']['content']['dashsupervisao'] = [
        'title' => __('Dashboard Supervisao', 'dashsupervisao'),
        'page'  => $CFG_GLPI['root_doc'] . '/plugins/dashsupervisao/front/dashboard.php',
        'icon'  => 'ti ti-chart-dots',
    ];

    return $menus;
}

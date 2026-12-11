<?php

/**
 * Plugin DashSupervisao - Dashboard de supervisão por hierarquia de grupo requerente
 *
 * @author  João Luiz
 * Baseado no plugin dashglpi de Diogo Berlanda (https://github.com/diberlanda95/dashglpi)
 * @license GPLv3+
 */

define('PLUGIN_DASHSUPERVISAO_VERSION', '1.1.0');
define('PLUGIN_DASHSUPERVISAO_MIN_GLPI_VERSION', '11.0.0');
define('PLUGIN_DASHSUPERVISAO_MAX_GLPI_VERSION', '11.0.99');

function plugin_version_dashsupervisao()
{
    return [
        'name'         => 'Dashboard Supervisão Pro',
        'version'      => PLUGIN_DASHSUPERVISAO_VERSION,
        'author'       => 'João Luiz, Diogo Berlanda (base)',
        'license'      => 'GPLv3+',
        'homepage'     => '',
        'requirements' => [
            'glpi' => [
                'min' => PLUGIN_DASHSUPERVISAO_MIN_GLPI_VERSION,
                'max' => PLUGIN_DASHSUPERVISAO_MAX_GLPI_VERSION,
            ],
        ],
    ];
}

/**
 * Registra hooks. Globalmente carrega apenas o menu.js (leve);
 * o script do dashboard é carregado só em front/dashboard.php.
 */
function plugin_init_dashsupervisao()
{
    global $PLUGIN_HOOKS;

    $PLUGIN_HOOKS['csrf_compliant']['dashsupervisao'] = true;

    // Aba "Dashboard Supervisão" em Administração > Perfis
    Plugin::registerClass(PluginDashsupervisaoProfile::class, ['addtabon' => Profile::class]);

    if (!Session::getLoginUserID()) {
        return;
    }

    $PLUGIN_HOOKS['redefine_menus']['dashsupervisao'] = 'plugin_dashsupervisao_redefine_menus';

    // GLPI 11 serve public/ na raiz do plugin: public/js/menu.js -> /plugins/dashsupervisao/js/menu.js
    $menuJs  = __DIR__ . '/public/js/menu.js';
    $version = file_exists($menuJs) ? filemtime($menuJs) : PLUGIN_DASHSUPERVISAO_VERSION;
    $PLUGIN_HOOKS['add_javascript']['dashsupervisao'] = 'js/menu.js?v=' . $version;
}

function plugin_dashsupervisao_check_prerequisites()
{
    return true;
}

function plugin_dashsupervisao_check_config()
{
    return true;
}

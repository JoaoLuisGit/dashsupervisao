<?php

/**
 * Plugin DashSupervisao - Endpoint AJAX (somente roteamento)
 *
 * GET ?action=dashboard_data | tickets_list | ranking_list (get_ranking) [&group_id=N]
 * A lógica de dados fica em inc/dashboard.class.php.
 */

ob_start();

require_once __DIR__ . '/../../../inc/includes.php';

function dashsupervisaoSendJson($payload, int $statusCode = 200): void
{
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
    http_response_code($statusCode);
    header('Content-Type: application/json; charset=UTF-8');
    Html::header_nocache();
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

if (!Session::getLoginUserID()) {
    dashsupervisaoSendJson(['error' => 'Sessão expirada ou utilizador não autenticado.'], 401);
}

if (!PluginDashsupervisaoAccess::canView()) {
    dashsupervisaoSendJson(['error' => 'Acesso negado para o seu perfil.'], 403);
}

// Libera o lock da sessão: permite as requisições paralelas do front
session_write_close();

$routes = [
    'dashboard_data' => 'getDashboardData',
    'tickets_list'   => 'getTicketsList',
    'ranking_list'   => 'getRanking',
    'get_ranking'    => 'getRanking',
];

$action  = (string) ($_GET['action'] ?? 'dashboard_data');
$groupId = (int) ($_GET['group_id'] ?? 0);

if (!isset($routes[$action])) {
    dashsupervisaoSendJson(['error' => 'Ação inválida.'], 400);
}

try {
    dashsupervisaoSendJson(
        call_user_func([PluginDashsupervisaoDashboard::class, $routes[$action]], $groupId > 0 ? $groupId : null)
    );
} catch (\Throwable $e) {
    Toolbox::logInFile('dashsupervisao', sprintf("[%s] %s in %s:%d\n", $action, $e->getMessage(), $e->getFile(), $e->getLine()));
    dashsupervisaoSendJson(['error' => 'Erro interno ao processar a requisição.'], 500);
}

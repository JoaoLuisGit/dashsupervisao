/**
 * DashSupervisao - Carregado globalmente no GLPI.
 * Única função: abrir o link do Dashboard em nova aba (delegação de clique,
 * funciona mesmo com menu renderizado depois do load).
 * A visibilidade do menu é decidida no servidor (hook.php).
 */
(function () {
    document.addEventListener('click', function (e) {
        var link = e.target.closest && e.target.closest('a[href*="/plugins/dashsupervisao/front/"]');
        if (!link || link.target === '_blank') {
            return;
        }
        link.setAttribute('target', '_blank');
        link.setAttribute('rel', 'noopener noreferrer');
    }, true);
})();

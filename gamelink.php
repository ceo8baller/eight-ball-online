<?php
/**
 * 8Ballers Game Link: the page that the game and the forum use to talk to each other.
 * Goes in the forum folder, next to mcp.php. The plugin with the same name goes in inc/plugins.
 * Opening this page in a browser does nothing.
 */
define('IN_MYBB', 1);
define('THIS_SCRIPT', 'gamelink.php');
ob_start();

function gl_out($data, $code = 200)
{
	while (ob_get_level() > 0)
	{
		ob_end_clean();
	}
	http_response_code($code);
	header('Content-Type: application/json; charset=utf-8');
	header('Cache-Control: no-store');
	header('X-Content-Type-Options: nosniff');
	echo json_encode($data);
	exit;
}
if (!isset($_SERVER['REQUEST_METHOD']) || $_SERVER['REQUEST_METHOD'] !== 'POST')
{
	gl_out(array('error' => 'Nothing to see here.'), 404);
}
chdir(dirname(__FILE__));

// ---------- 1. The game server tells us something (signed with the private key) ----------
if (isset($_SERVER['HTTP_X_POST_SIGN']))
{
	define('NO_ONLINE', 1);
	$gl_raw = (string)file_get_contents('php://input', false, null, 0, 20001);
	$gl_time = isset($_SERVER['HTTP_X_POST_TIME']) ? (string)$_SERVER['HTTP_X_POST_TIME'] : '';
	$gl_key = trim((string)@file_get_contents('/etc/8ballers-mcp.key'));
	if (strlen($gl_key) < 32)
	{
		gl_out(array('error' => 'the forum cannot read the MCP key'), 500);
	}
	if (strlen($gl_raw) > 20000 || !ctype_digit($gl_time) || abs(time() - (int)$gl_time) > 300 ||
		!hash_equals(hash_hmac('sha256', 'gamelink.'.$gl_time.'.'.$gl_raw, $gl_key), (string)$_SERVER['HTTP_X_POST_SIGN']))
	{
		gl_out(array('error' => 'the forum did not accept the signature'), 403);
	}
	require_once './inc/init.php';
	if (!function_exists('gamelink_find') || !gamelink_is_installed())
	{
		gl_out(array('error' => 'the 8Ballers Game Link plugin is not switched on in the forum'), 503);
	}
	$mybb->user = array('uid' => 0, 'username' => '', 'usergroup' => 1, 'additionalgroups' => '', 'displaygroup' => 0, 'language' => '');
	$mybb->usergroup = usergroup_permissions(1);
	$lang->set_language($mybb->settings['bblanguage']);
	$lang->load('global');
	$lang->load('messages');
	$gl_in = json_decode($gl_raw, true);
	$gl_do = is_array($gl_in) && isset($gl_in['do']) ? $gl_in['do'] : '';
	if ($gl_do === 'check')
	{
		$gl_g = $cache->read('usergroups');
		$gl_q = $db->simple_select('users', 'COUNT(*) AS n', "gameid<>'0'");
		gl_out(array('ok' => 1, 'linked' => (int)$db->fetch_field($gl_q, 'n'), 'mod' => isset($gl_g[GAMELINK_MOD]) ? $gl_g[GAMELINK_MOD]['title'] : 'missing', 'admin' => isset($gl_g[GAMELINK_ADMIN]) ? $gl_g[GAMELINK_ADMIN]['title'] : 'missing'));
	}
	$gl_p = $gl_do === 'sync' ? gamelink_player(isset($gl_in['player']) ? $gl_in['player'] : null) : null;
	if (!$gl_p)
	{
		gl_out(array('error' => 'the message was not readable'), 400);
	}
	$gl_u = gamelink_find($gl_p['id']);
	if (!$gl_u)
	{
		if ($gl_p['role'] === 'user')
		{
			gl_out(array('ok' => 1, 'note' => ''));
		}
		if (gamelink_taken($gl_p['username']))
		{
			gl_out(array('ok' => 1, 'note' => 'an older forum account has the same name. They get their staff group when they open the forum and connect it.'));
		}
		$gl_u = gamelink_create($gl_p); // new staff get their forum account straight away
		if (empty($gl_u['uid']))
		{
			gl_out(array('error' => 'the forum account could not be made: '.(isset($gl_u['error']) ? $gl_u['error'] : 'unknown')), 500);
		}
	}
	gamelink_copy($gl_u, $gl_p);
	gl_out(array('ok' => 1, 'note' => gamelink_role($gl_u, $gl_p['role'], !empty($gl_in['role']))));
}

// ---------- 2. A visitor's browser: "I am logged in to the game" ----------
// The extra header can only be sent by our own pages, so other websites cannot log anybody in or out
if (!isset($_SERVER['HTTP_X_GAME_LINK']))
{
	gl_out(array('error' => ''), 403);
}
require_once './global.php';
if (!function_exists('gamelink_find') || !gamelink_is_installed())
{
	gl_out(array('error' => ''), 503);
}
$gl_uid = (int)$mybb->user['uid'];
if (!verify_post_check($mybb->get_input('my_post_key'), true))
{
	gl_out(array('error' => ''), 403);
}
if ($mybb->get_input('leave') !== '')
{
	if ($gl_uid && hash_equals((string)$mybb->user['logoutkey'], $mybb->get_input('leave')))
	{
		my_unsetcookie('mybbuser');
		my_unsetcookie('sid');
		$db->delete_query('sessions', "sid='".$db->escape_string($session->sid)."'");
	}
	gl_out(array('ok' => 1));
}
$gl_who = json_decode(gamelink_game('/api/forum/who', array('token' => substr($mybb->get_input('token'), 0, 2000))), true);
if (!is_array($gl_who) || empty($gl_who['ok']))
{
	// An old game login is nothing to worry the visitor about. A banned or closed account is told.
	gl_out(array('error' => is_array($gl_who) && isset($gl_who['error']) && strpos($gl_who['error'], 'cannot be used') !== false ? $gl_who['error'] : ''));
}
$gl_p = gamelink_player(isset($gl_who['player']) ? $gl_who['player'] : null);
if (!$gl_p)
{
	gl_out(array('error' => ''));
}
$gl_u = gamelink_find($gl_p['id']);
if (!$gl_u && $gl_uid && empty($mybb->user['gameid']))
{
	// Logged in to both, and neither is connected: they own both accounts, so one click connects them
	if ($mybb->get_input('connect') !== '1')
	{
		gl_out(array('ask' => 'connect', 'forum' => $mybb->user['username'], 'game' => $gl_p['username']));
	}
	$db->update_query('users', array('gameid' => $gl_p['id'], 'gamemade' => 0), "uid='".$gl_uid."' AND gameid='0'");
	$gl_u = gamelink_find($gl_p['id']);
}
elseif (!$gl_u)
{
	$gl_same = gamelink_taken($gl_p['username']);
	if ($gl_same && $mybb->get_input('make') !== '1')
	{
		$gl_old = get_user($gl_same);
		if (empty($gl_old['gameid']))
		{
			gl_out(array('ask' => 'taken', 'name' => $gl_p['username']));
		}
	}
	$gl_u = gamelink_create($gl_p);
}
if (empty($gl_u['uid']))
{
	gl_out(array('error' => 'Your forum account could not be made. Please tell a member of staff.'));
}
gamelink_copy($gl_u, $gl_p);
gamelink_role($gl_u, $gl_p['role'], false);
if ((int)$gl_u['uid'] !== $gl_uid)
{
	gamelink_login($gl_u);
}
gl_out(array('ok' => 1));

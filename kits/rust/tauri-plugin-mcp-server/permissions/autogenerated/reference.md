## Default Permission

Read the MCP server's status, switch it on or off, and rotate its token. The
token itself is never returned to the webview.

#### This default permission set includes the following:

- `allow-status`
- `allow-set-enabled`
- `allow-rotate-token`

## Permission Table

<table>
<tr>
<th>Identifier</th>
<th>Description</th>
</tr>


<tr>
<td>

`mcp-server:allow-rotate-token`

</td>
<td>

Enables the rotate_token command without any pre-configured scope.

</td>
</tr>

<tr>
<td>

`mcp-server:deny-rotate-token`

</td>
<td>

Denies the rotate_token command without any pre-configured scope.

</td>
</tr>

<tr>
<td>

`mcp-server:allow-set-enabled`

</td>
<td>

Enables the set_enabled command without any pre-configured scope.

</td>
</tr>

<tr>
<td>

`mcp-server:deny-set-enabled`

</td>
<td>

Denies the set_enabled command without any pre-configured scope.

</td>
</tr>

<tr>
<td>

`mcp-server:allow-status`

</td>
<td>

Enables the status command without any pre-configured scope.

</td>
</tr>

<tr>
<td>

`mcp-server:deny-status`

</td>
<td>

Denies the status command without any pre-configured scope.

</td>
</tr>
</table>
